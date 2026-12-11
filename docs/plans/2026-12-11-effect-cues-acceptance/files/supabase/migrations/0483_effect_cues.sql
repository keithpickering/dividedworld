-- STUB (acceptance pack, effect cues, Task 1): the two functions exist and raise, so the acceptance test fails on its
-- first call and not on a missing function. The build replaces this file with the real migration.
create function close_cue(card text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;
create function follow_cue(card text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;
revoke execute on function close_cue(text), follow_cue(text) from public, anon;
grant execute on function close_cue(text), follow_cue(text) to authenticated;
