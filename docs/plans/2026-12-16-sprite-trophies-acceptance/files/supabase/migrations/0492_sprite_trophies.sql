-- Acceptance stub (replaced by the build's migration of the same name): make_trophy takes a picture's size and ignores it.
create function make_trophy(trophy_name text, said text, art_key text, is_belt boolean, art_width integer, art_height integer) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select make_trophy(trophy_name, said, art_key, is_belt) $$;
revoke execute on function make_trophy(text, text, text, boolean, integer, integer) from public, anon;
grant execute on function make_trophy(text, text, text, boolean, integer, integer) to authenticated;
