-- Acceptance stub (replaced by the build's migration of the same name): on_system_board says no thread is on The System's board.
create function public.on_system_board(ids uuid[]) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$ select '{}'::uuid[] $$;
revoke execute on function public.on_system_board(uuid[]) from public, anon, authenticated;
grant execute on function public.on_system_board(uuid[]) to service_role;
