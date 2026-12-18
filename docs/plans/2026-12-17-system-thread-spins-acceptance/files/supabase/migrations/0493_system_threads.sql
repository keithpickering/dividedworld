-- Acceptance stub (replaced by the build's migration of the same name): system_threads says no thread is on The System's board.
create function public.system_threads(ids uuid[]) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$ select '{}'::uuid[] $$;
revoke execute on function public.system_threads(uuid[]) from public, anon, authenticated;
grant execute on function public.system_threads(uuid[]) to service_role;
